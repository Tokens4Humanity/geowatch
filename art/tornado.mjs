import sharp from "sharp";
const frames = [];
for (let j = 0; j < 36; j++) {
  let source = "variants/t" + String(j).padStart(2, "0") + ".png";
  frames.push({
    input: await sharp(source).resize(128, 128).png().toBuffer(),
    top: Math.floor(j / 6) * 128,
    left: (j % 6) * 128,
  });
}
await sharp({
  create: { width: 768, height: 768, channels: 4, background: "#00000000" },
})
  .composite(frames)
  .webp({ quality: 90, alphaQuality: 85, effort: 5 })
  .toFile("src/tornado.webp");
