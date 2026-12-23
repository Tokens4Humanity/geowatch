import sharp from "sharp";
import fs from "node:fs";
const frames = [[], []],
  stack = [];
const width = 488,
  height = 246;
for (let j = 0; j < 36; j++) {
  let source = "variants/d" + String(j).padStart(2, "0") + ".png";
  let parts = [];
  for (let i = 0; i < 2; i++) {
    const cell = sharp(source).extract({
      left: i * 232,
      top: 0,
      width: 232,
      height: 232,
    });
    frames[i].push({
      input: await cell.clone().resize(128, 128).png().toBuffer(),
      top: Math.floor(j / 6) * 128,
      left: (j % 6) * 128,
    });
    parts.push({
      input: await cell.clone().resize(170, 170).png().toBuffer(),
      top: 12,
      left: 37 + i * 244,
    });
  }
}
for (let i = 0; i < 2; i++) {
  const name = ["river", "wave"][i];
  await sharp({
    create: { width: 768, height: 768, channels: 4, background: "#00000000" },
  })
    .composite(frames[i])
    .webp({ quality: 90, alphaQuality: 85, effort: 5 })
    .toFile("src/" + name + ".webp");
}
