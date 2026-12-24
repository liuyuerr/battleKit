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
] as Skill[]

export const skills: Skill[] = authors.map((skill) => linkProjectiles(skill, projectileLibrary, buffLibrary))
