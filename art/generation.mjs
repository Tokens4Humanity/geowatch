import sharp from "sharp";
const names = ["hydro", "wind", "solar", "thermal", "nuclear", "gas", "coal"];
for (let i = 0; i < names.length; i++) {
  const frames = [];
  for (let j = 0; j < 36; j++) {
    let input = await sharp("variants/g" + ("0" + j).slice(-2) + ".png")
      .extract({ left: i * 192, top: 0, width: 192, height: 192 })
      .resize(128, 128)
      .png()
      .toBuffer();
    frames.push({ input, top: Math.floor(j / 6) * 128, left: (j % 6) * 128 });
  }
  const sprite = sharp({
    create: { width: 768, height: 768, channels: 4, background: "#00000000" },
  }).composite(frames);
  await sprite
    .webp({ quality: 89, alphaQuality: 85, effort: 5 })
    .toFile("src/" + names[i] + ".webp");
}
