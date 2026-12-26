import type { AssetIndex } from './generated/asset-index.js';
import type { Character } from './generated/character.js';
import type { Manifest } from './generated/manifest.js';
import type { RenderProfile } from './generated/render-profile.js';
import type { Scene } from './generated/scene.js';

export type { AssetIndex, Character, Manifest, RenderProfile, Scene };

export type Asset = AssetIndex['assets'][number];
export type AssetType = Asset['type'];
export type Plane = Scene['planes'][number];
export type SceneElement = Plane['elements'][number];
export type Cue = Scene['cues'][number];
export type Caption = Scene['captions'][number];
export type CharacterPart = Character['parts'][number];

export interface PackageDocuments {
  manifest: Manifest;
  assetIndex: AssetIndex;
  renderProfile: RenderProfile;
  /** In manifest order. */
  scenes: Scene[];
  /** In manifest order. */
  characters: Character[];
}
