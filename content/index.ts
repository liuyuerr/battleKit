import { linkProjectiles } from '../packages/compiler'
import prototypes from './projectiles.json'
import returning_sword from './skills/returning_sword.json'
import pulse_ring from './skills/pulse_ring.json'
import type { Buff, Skill, Projectile } from '../packages/schema/model'
import burn from './buffs/burn.json'
import poison from './buffs/poison.json'
import bleed from './buffs/bleed.json'
import shock from './buffs/shock.json'
import slow from './buffs/slow.json'
import stun from './buffs/stun.json'
import freeze from './buffs/freeze.json'
import root from './buffs/root.json'
import silence from './buffs/silence.json'
import weakness from './buffs/weakness.json'
import vulnerable from './buffs/vulnerable.json'
import wound from './buffs/wound.json'
import rage from './buffs/rage.json'
import haste from './buffs/haste.json'
import protection from './buffs/protection.json'
import shield from './buffs/shield.json'
import armor from './buffs/armor.json'
import invulnerable from './buffs/invulnerable.json'
import ember_dash from './skills/ember_dash.json'
import triple_slash from './skills/triple_slash.json'
import heavy_strike from './skills/heavy_strike.json'
import blade_fan from './skills/blade_fan.json'
import fireball from './skills/fireball.json'
import chain_lightning from './skills/chain_lightning.json'
import whirlwind from './skills/whirlwind.json'
import poison_mist from './skills/poison_mist.json'
import meteor_rain from './skills/meteor_rain.json'
import marked_blades from './skills/marked_blades.json'
import orbit_blades from './skills/orbit_blades.json'
import frost_nova from './skills/frost_nova.json'
import ignition from './skills/ignition.json'
import counter from './skills/counter.json'
import lightning_storm from './skills/lightning_storm.json'
import sanctuary from './skills/sanctuary.json'
import detonate from './skills/detonate.json'
import sword_basic from './skills/sword_basic.json'
import wind_draw from './skills/wind_draw.json'
import aegis_cut from './skills/aegis_cut.json'
import skyfall from './skills/skyfall.json'
import sword_echo from './skills/sword_echo.json'
import knife_basic from './skills/knife_basic.json'
import twin_fang from './skills/twin_fang.json'
import shadow_pass from './skills/shadow_pass.json'
import veil_step from './skills/veil_step.json'
import hook_blade from './skills/hook_blade.json'
import last_light from './skills/last_light.json'
import venom_edge from './skills/venom_edge.json'
import venom_burst from './skills/venom_burst.json'
import shade_mark from './skills/shade_mark.json'
import night_rush from './skills/night_rush.json'
import falling_knives from './skills/falling_knives.json'
import phantom_dance from './skills/phantom_dance.json'
import bow_basic from './skills/bow_basic.json'
import split_shot from './skills/split_shot.json'
import full_draw from './skills/full_draw.json'
import vault_shot from './skills/vault_shot.json'
import pinning_arrow from './skills/pinning_arrow.json'
import echo_arrow from './skills/echo_arrow.json'
import hawk_eye from './skills/hawk_eye.json'
import firing_line from './skills/firing_line.json'
import thorn_trap from './skills/thorn_trap.json'
import star_rain from './skills/star_rain.json'
import spiral_shot from './skills/spiral_shot.json'
import gale_quiver from './skills/gale_quiver.json'
import sun_arrow from './skills/sun_arrow.json'
import staff_basic from './skills/staff_basic.json'
import frost_step from './skills/frost_step.json'
import star_familiar from './skills/star_familiar.json'
import astral_gate from './skills/astral_gate.json'

export const buffLibrary = {
  burn,
  poison,
  bleed,
  shock,
  slow,
  stun,
  freeze,
  root,
  silence,
  weakness,
  vulnerable,
  wound,
  rage,
  haste,
  protection,
  shield,
  armor,
  invulnerable,
} as Record<string, Buff>
export const projectileLibrary = prototypes as Record<string, Projectile>
const authors = [
  ember_dash,
  triple_slash,
  heavy_strike,
  blade_fan,
  fireball,
  chain_lightning,
  whirlwind,
  meteor_rain,
  orbit_blades,
  frost_nova,
  ignition,
  counter,
  detonate,
  poison_mist,
  marked_blades,
  lightning_storm,
  sanctuary,
  pulse_ring,
  returning_sword,
  sword_basic,
  wind_draw,
  aegis_cut,
  skyfall,
  sword_echo,
  knife_basic,
  twin_fang,
  shadow_pass,
  veil_step,
  hook_blade,
  last_light,
  venom_edge,
  venom_burst,
  shade_mark,
  night_rush,
  falling_knives,
  phantom_dance,
  bow_basic,
  split_shot,
  full_draw,
  vault_shot,
  pinning_arrow,
  echo_arrow,
  hawk_eye,
  firing_line,
  thorn_trap,
  star_rain,
  spiral_shot,
  gale_quiver,
  sun_arrow,
  staff_basic,
  frost_step,
  star_familiar,
  astral_gate,
] as Skill[]

export const skills: Skill[] = authors.map((skill) => linkProjectiles(skill, projectileLibrary, buffLibrary))
