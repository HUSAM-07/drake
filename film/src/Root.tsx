import React from "react";
import { Composition, continueRender, delayRender } from "remotion";
import { NightShift, DURATION } from "./NightShift";
import { FPS, H, W, loadFonts } from "./theme";

const fonts = delayRender("fonts");
loadFonts().then(() => continueRender(fonts));

export const Root: React.FC = () => (
  <Composition id="NightShift" component={NightShift} durationInFrames={DURATION * FPS} fps={FPS} width={W} height={H} />
);
