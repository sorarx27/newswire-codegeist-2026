import React from "react";
import {
  AbsoluteFill,
  Composition,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export const TitleCard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoScale = spring({ frame, fps, config: { damping: 14 } });
  const textOpacity = interpolate(frame, [18, 38], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const textY = interpolate(frame, [18, 38], [24, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const barWidth = interpolate(frame, [28, 58], [0, 420], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#14213D",
        justifyContent: "center",
        alignItems: "center",
        fontFamily: "Segoe UI, Arial, sans-serif",
      }}
    >
      <div
        style={{
          transform: `scale(${logoScale})`,
          display: "flex",
          backgroundColor: "#FFFFFF",
          borderRadius: 28,
          padding: 18,
        }}
      >
        <Img src={staticFile("logo.png")} style={{ width: 200, height: 200 }} />
      </div>
      <div
        style={{
          opacity: textOpacity,
          transform: `translateY(${textY}px)`,
          marginTop: 36,
          textAlign: "center",
        }}
      >
        <div style={{ color: "#FFFFFF", fontSize: 84, fontWeight: 800, letterSpacing: 1 }}>NewsWire</div>
        <div style={{ color: "#C22730", fontSize: 34, fontWeight: 700, marginTop: 10 }}>
          The editorial desk that remembers
        </div>
      </div>
      <div style={{ width: barWidth, height: 8, backgroundColor: "#C22730", marginTop: 40, borderRadius: 4 }} />
    </AbsoluteFill>
  );
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="NewsWireTitle"
        component={TitleCard}
        durationInFrames={90}
        fps={30}
        width={1920}
        height={1080}
      />
    </>
  );
};
