export type MediaType = 'photo' | 'video' | 'audio' | 'file';

export type FaceAngleCategory =
  | 'Front'
  | 'Three-Quarter Left'
  | 'Three-Quarter Right'
  | 'Profile Left'
  | 'Profile Right'
  | 'High Angle'
  | 'Low Angle';

export const FACE_ANGLE_SLOTS: FaceAngleCategory[] = [
  'Front',
  'Three-Quarter Left',
  'Three-Quarter Right',
  'Profile Left',
  'Profile Right',
  'High Angle',
  'Low Angle',
];

export type FilterPresetId =
  | 'original'
  | 'vivid'
  | 'matte'
  | 'monochrome'
  | 'amber35'
  | 'coolSlate'
  | 'cineTeal'
  | 'noir';

export interface MediaEdits {
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  warmth: number; // -100..100
  exposure: number; // -100..100
  sharpness: number; // 0..100
  vignette: number; // 0..100
  grain: number; // 0..100
  blur: number; // 0..20
  duotoneTint: 'none' | 'amber' | 'cobalt' | 'crimson' | 'emerald';
  filterPreset: FilterPresetId;
  rotation: number; // 0, 90, 180, 270
  straighten: number; // -45..45
  flipH: boolean;
  crop?: {
    x: number; // 0..1
    y: number; // 0..1
    width: number; // 0..1
    height: number; // 0..1
  };
}

export const DEFAULT_EDITS: MediaEdits = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  exposure: 0,
  sharpness: 0,
  vignette: 0,
  grain: 0,
  blur: 0,
  duotoneTint: 'none',
  filterPreset: 'original',
  rotation: 0,
  straighten: 0,
  flipH: false,
};

export interface ExifMetadata {
  camera?: string;
  lens?: string;
  iso?: number;
  aperture?: string;
  shutter?: string;
  location?: string;
}

export interface Point2D {
  x: number; // 0..1000 normalized
  y: number; // 0..1000 normalized
}

export type CutoutMaskMode = 'sticker_head' | 'face_mask';

export interface NormalizedBox {
  x: number; // 0..1000
  y: number; // 0..1000
  width: number; // 0..1000
  height: number; // 0..1000
}

export interface DetectedFaceMeta {
  id: string;
  profileId?: string;
  suggestedName?: string;
  descriptorSummary: string;
  angleCategory: FaceAngleCategory;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  confidence: number;
  boundingBox: NormalizedBox;
  faceCenter: { x: number; y: number };
  headContour?: Point2D[];
  faceMaskContour?: Point2D[];
}

export interface MediaItem {
  id: string;
  title: string;
  type: MediaType;
  src: string; // DataURL, asset URL, or hydrated blob: ObjectURL
  thumbnailSrc?: string;
  mimeType: string;
  fileExtension?: string;
  hasBlob?: boolean;
  isPreviewable?: boolean;
  width: number;
  height: number;
  durationSec?: number;
  sizeBytes: number;
  folderId: string;
  createdAt: number;
  isFavorite: boolean;
  isVaulted: boolean;
  tags: string[];
  exif?: ExifMetadata;
  edits?: MediaEdits;
  detectedFaces?: DetectedFaceMeta[];
}

export interface GalleryFolder {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
  isSystem?: boolean;
}

export interface FaceProfile {
  id: string;
  name: string;
  descriptorSummary: string;
  coverCutoutUrl: string;
  createdAt: number;
  updatedAt: number;
}

export interface FaceAngleRecord {
  id: string;
  profileId: string;
  sourceMediaId: string;
  angleCategory: FaceAngleCategory;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  hardnessPercent: number; // Default 65
  featherRadiusPx: number;
  maskMode?: CutoutMaskMode;
  stickerBorderPx?: number;
  cutoutDataUrl: string; // Transparent PNG with 65% hardness feathered edge
  originalCropUrl: string;
  boundingBox: NormalizedBox;
  capturedAt: number;
}

export type SlideshowAnimation =
  | 'kenburns'
  | 'crossfade'
  | 'slide'
  | 'flip3d'
  | 'iriszoom';

export type MainTab = 'photos' | 'folders' | 'faces' | 'vault' | 'github' | 'brand';

export type ViewLayoutMode = 'grid' | 'list';

export type GridDensityMode = 'compact' | 'standard' | 'cards';

export interface MediaFilterState {
  query: string;
  type: 'all' | 'photo' | 'video' | 'audio' | 'file';
  orientation: 'all' | 'portrait' | 'landscape' | 'square';
  favoritesOnly: boolean;
  facesOnly: boolean;
  folderId: string | 'all';
  sortBy: 'newest' | 'oldest' | 'largest' | 'name';
}
