// Time is local to the device. Midnight is also the daily progress boundary.
export const scenes = [
  ["auto", "自動（現在時刻）"],
  ["morning", "朝焼け"],
  ["day", "青空"],
  ["evening", "夕焼け"],
  ["night", "星空"],
];
export const studyBackgrounds = [
  ["scene", "風景を表示"],
  ["plain", "集中モード（単色）"],
];

export function nextBoundary(now) {
  return [5, 11, 16, 19, 24].find((hour) => now.getHours() < hour);
}

export function updateScene(now = new Date()) {
  const root = document.documentElement;
  const automatic = {
    5: "night",
    11: "morning",
    16: "day",
    19: "evening",
    24: "night",
  };
  const selected = root.dataset.scene;
  const light =
    !selected || selected === "auto" ? automatic[nextBoundary(now)] : selected;
  if (root.dataset.light === light) return;
  root.dataset.light = light;
  window.dispatchEvent(new Event("duo-scene-change"));
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(
    root,
  )
    .getPropertyValue("--sky")
    .trim();
}
