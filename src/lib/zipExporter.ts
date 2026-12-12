import JSZip from "jszip";
import { FaceAngleRecord, FaceProfile } from "../types/gallery";
import { isAndroidNativeApp, saveBlobViaAndroidBridge } from "./androidBridge";

function dataUrlToBase64(dataUrl: string): string {
  const idx = dataUrl.indexOf(",");
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

function sanitizeFileName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "profile";
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (isAndroidNativeApp()) {
    void saveBlobViaAndroidBridge(blob, filename);
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function exportProfileAnglesZip(
  profile: FaceProfile,
  angles: FaceAngleRecord[],
  includeOriginalCrops = true
): Promise<void> {
  const zip = new JSZip();
  const safeName = sanitizeFileName(profile.name);
  const root = zip.folder(`${safeName}_face_angles`)!;
  const cutoutsFolder = root.folder("cutouts_65_hardness")!;
  const originalsFolder = includeOriginalCrops ? root.folder("source_crops")! : null;

  const manifest = {
    profileId: profile.id,
    name: profile.name,
    descriptorSummary: profile.descriptorSummary,
    exportedAt: new Date().toISOString(),
    totalAngles: angles.length,
    angles: angles.map((a, index) => {
      const slug = `${String(index + 1).padStart(2, "0")}_${sanitizeFileName(a.angleCategory)}`;
      const cutoutFile = `cutouts_65_hardness/${slug}.png`;
      const originalFile = includeOriginalCrops ? `source_crops/${slug}.jpg` : undefined;

      cutoutsFolder.file(`${slug}.png`, dataUrlToBase64(a.cutoutDataUrl), {
        base64: true,
      });

      if (originalsFolder && a.originalCropUrl) {
        originalsFolder.file(`${slug}.jpg`, dataUrlToBase64(a.originalCropUrl), {
          base64: true,
        });
      }

      return {
        id: a.id,
        angleCategory: a.angleCategory,
        yawDeg: a.yawDeg,
        pitchDeg: a.pitchDeg,
        rollDeg: a.rollDeg,
        hardnessPercent: a.hardnessPercent,
        featherRadiusPx: a.featherRadiusPx,
        capturedAt: new Date(a.capturedAt).toISOString(),
        cutoutFile,
        originalFile,
      };
    }),
  };

  root.file("manifest.json", JSON.stringify(manifest, null, 2));
  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  triggerBlobDownload(blob, `${safeName}_face_angles.zip`);
}

export async function exportAllProfilesZip(
  profiles: FaceProfile[],
  allAngles: FaceAngleRecord[]
): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder("kroma_face_profiles_backup")!;

  const summary: Array<{
    profileId: string;
    name: string;
    angleCount: number;
    folder: string;
  }> = [];

  for (const profile of profiles) {
    const safeName = sanitizeFileName(profile.name);
    const personFolder = root.folder(safeName)!;
    const cutoutsFolder = personFolder.folder("cutouts")!;
    const personAngles = allAngles.filter((a) => a.profileId === profile.id);

    const manifest = {
      profileId: profile.id,
      name: profile.name,
      descriptorSummary: profile.descriptorSummary,
      angles: personAngles.map((a, idx) => {
        const slug = `${String(idx + 1).padStart(2, "0")}_${sanitizeFileName(a.angleCategory)}`;
        cutoutsFolder.file(`${slug}.png`, dataUrlToBase64(a.cutoutDataUrl), {
          base64: true,
        });
        return {
          angleCategory: a.angleCategory,
          yawDeg: a.yawDeg,
          pitchDeg: a.pitchDeg,
          hardnessPercent: a.hardnessPercent,
          featherRadiusPx: a.featherRadiusPx,
          file: `cutouts/${slug}.png`,
        };
      }),
    };

    personFolder.file("manifest.json", JSON.stringify(manifest, null, 2));
    summary.push({
      profileId: profile.id,
      name: profile.name,
      angleCount: personAngles.length,
      folder: safeName,
    });
  }

  root.file(
    "backup_index.json",
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        totalProfiles: profiles.length,
        totalAngles: allAngles.length,
        profiles: summary,
      },
      null,
      2
    )
  );

  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  triggerBlobDownload(blob, "kroma_face_profiles_backup.zip");
}
