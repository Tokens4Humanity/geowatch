import sharp from "sharp";
const width = 860,
  height = 302,
  stack = [],
  icons = [[], [], [], []];
const names = ["Shield", "Broadcast tower", "Warning triangle", "Megaphone"];
for (let j = 0; j < 36; j++) {
  let source = "variants/a" + String(j).padStart(2, "0") + ".png",
    parts = [];
  for (let i = 0; i < 4; i++) {
    let cell = sharp(source).extract({
      left: i * 232,
      top: 0,
      width: 232,
      height: 232,
    });
    icons[i].push({
      input: await cell.clone().resize(128, 128).png().toBuffer(),
      top: Math.floor(j / 6) * 128,
      left: (j % 6) * 128,
    });
    parts.push({
      input: await cell.clone().resize(157, 157).png().toBuffer(),
      left: 37 + i * 210,
      top: 10,
    });
    parts.push({
      input: await cell.clone().resize(46, 46).png().toBuffer(),
      left: 92 + i * 210,
      top: 232,
    });
  }
}
for (let i = 0; i < 4; i++) {
  await sharp({
    create: { width: 768, height: 768, channels: 4, background: "#00000000" },
  })
    .composite(icons[i])
    .webp({ quality: 90, alphaQuality: 85, effort: 5 })
    .toFile(
      i === 3 ? "src/alert.webp" : "art/alternatives/alert" + i + ".webp",
    );
}
