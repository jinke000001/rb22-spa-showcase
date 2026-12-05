export interface Segment {
  id: string;
  label: string;
  from: string;
  to: string;
  frames: number;
  tyreIn: string;
  tyreOut: string;
  file: string | null;
}

export const presets = [
  { id: 'scenario_1_single_flying_broadcast', title: '转播飞驰一圈', detail: '从计时线出发，过线结束', mode: '赛事转播' },
  { id: 'scenario_2_full_cross_speed_pit_return', title: '点火出场到回库', detail: '正常转飞驰，四轮快换，回库熄火', mode: '转播 + 无人机' },
  { id: 'scenario_3_drone_flying_to_normal', title: '无人机飞驰转正常', detail: '飞驰圈接正常圈，再次通过计时线', mode: '含无人机' },
] as const;

type Speed = 'normal' | 'flying';
type Camera = 'bc' | 'dr';
export interface Lap {
  speed: Speed;
  camera: Camera;
}
export interface RouteOptions {
  start: 'timing' | 'garage';
  laps: Lap[];
  pitAfter: number;
  returnGarage: boolean;
}

export function composeRoute(options: RouteOptions): string[] {
  const { start, laps, pitAfter, returnGarage } = options;
  if (!laps.length) throw new Error('请添加至少一圈。');
  if ((start === 'garage' && laps[0].speed !== 'normal') ||
      (pitAfter > 0 && pitAfter < laps.length && laps[pitAfter].speed !== 'normal')) {
    throw new Error('出站后的第一圈请选择正常配速。');
  }

  const route: string[] = [];
  const add = (...parts: string[]) => route.push(...parts.map((part) => `seg_${part}`));
  if (start === 'garage') add('garage_exit_to_merge', `outlap_merge_to_timing_normal_${laps[0].camera}`);

  let crossedAtNormalSpeed = start === 'garage';
  let afterTransition = false;
  for (const [index, lap] of laps.entries()) {
    const next = laps[index + 1];
    const stop = pitAfter === index + 1;
    const changesSpeed = next && next.speed !== lap.speed && !stop;
    const entry = afterTransition ? 'post_trans' : crossedAtNormalSpeed ? 'main_cont' : 'main';
    const exit = changesSpeed ? (lap.speed === 'normal' ? '_to_n2f' : '_to_f2n') : '';
    add(`lap_${lap.speed}_${entry}${exit}_${lap.camera}`);

    afterTransition = false;
    crossedAtNormalSpeed = false;
    if (changesSpeed) {
      add(`trans_${lap.speed}_to_${next.speed}`);
      afterTransition = true;
    } else if (stop) {
      add('pit_stop_split_to_merge');
      if (next || !returnGarage) {
        add(`outlap_merge_to_timing_normal_${next?.camera ?? 'bc'}`);
        crossedAtNormalSpeed = true;
      } else {
        add('outlap_merge_to_split_normal_bc');
      }
    } else {
      add(`lap_${lap.speed}_finish_${lap.camera}`);
      crossedAtNormalSpeed = lap.speed === 'normal';
    }
  }

  if (returnGarage) {
    if (pitAfter !== laps.length) {
      const last = laps[laps.length - 1];
      const entry = last.speed === 'normal' ? 'main_cont' : 'main';
      add(`lap_${last.speed}_${entry}_${last.camera}`);
    }
    add('return_pitlane_approach', 'return_garage_shutoff_push');
  }
  return route;
}

export function resolveRoute(ids: readonly string[], catalog: Map<string, Segment>): Segment[] {
  const route: Segment[] = [];
  let tyre = 'original_soft_red';
  for (const id of ids) {
    const next = catalog.get(id);
    if (!next) throw new Error('此路线的片段清单不完整。');
    const previous = route.at(-1);
    if (previous && previous.to !== next.from) throw new Error('此路线的片段接头不匹配。');
    if (next.tyreIn !== 'any_fitted_soft_red' && next.tyreIn !== tyre) {
      throw new Error('所选路线的轮胎状态无法衔接。');
    }
    if (next.tyreOut !== 'same_as_entry') tyre = next.tyreOut;
    route.push(next);
  }
  if (!route.length) throw new Error('Spa 片段清单暂不可用。');
  return route;
}
