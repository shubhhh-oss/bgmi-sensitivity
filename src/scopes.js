// Tested scopes. Zoom values set the drill's view and the order for estimates.
export const ANCHORS = [
  { id: "none", name: "No scope", zoom: 1 },
  { id: "dot", name: "Red dot", zoom: 1.3 },
  { id: "x3", name: "3x scope", zoom: 3 },
  { id: "x6", name: "6x scope", zoom: 6 },
];
export const anchor = (id) => ANCHORS.find((a) => a.id === id);

// Width of the view in degrees. 80 is the usual third-person view.
export const viewWidth = (zoom) =>
  (2 * Math.atan(Math.tan((40 * Math.PI) / 180) / zoom) * 180) / Math.PI;

// Aim drills set the normal slider. Recoil drills set the ADS one, used while firing.
export const SESSIONS = ["gyro", "touch"].flatMap((input) => [
  ...["none", "dot", "x3", "x6"].map((scope) => ({ id: `${input}-aim-${scope}`, input, drill: "aim", scope })),
  ...["dot", "x3", "x6"].map((scope) => ({ id: `${input}-recoil-${scope}`, input, drill: "recoil", scope })),
]);
export const SLIDER = {
  gyro: { aim: "Gyroscope", recoil: "ADS Gyroscope" },
  touch: { aim: "Camera", recoil: "ADS" },
};
