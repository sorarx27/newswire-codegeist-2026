import React from "react";
import {
  AbsoluteFill,
  Audio,
  Composition,
  Img,
  OffthreadVideo,
  Sequence,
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

const INTRO_FRAMES = 90;
const END_FRAMES = 105;

const SEGMENTS = [
  { clip: "clips/s1_setup.mp4", audio: "narration/a_setup.wav", frames: 519, kicker: "SETUP", line: "Connect, pick your niche, define topics" },
  { clip: "clips/s2_scout.mp4", audio: "narration/b_scout.wav", frames: 645, kicker: "SCOUT + TRIAGE", line: "Live discovery per topic · coverage-scored candidates" },
  { clip: "clips/s3_research.mp4", audio: "narration/c_research.wav", frames: 352, kicker: "SELECT + RESEARCH", line: "Human gate · sourced brief in Confluence" },
  { clip: "clips/s4_qa.mp4", audio: "narration/d_qa.wav", frames: 439, kicker: "QA VERIFICATION", line: "Declined claims auto-revise once, then escalate" },
  { clip: "clips/s5_writer.mp4", audio: "narration/e_writer.wav", frames: 474, kicker: "WRITE + PUBLISH", line: "House-voice draft · copy HTML, text, or Markdown" },
  { clip: "clips/s6_memory.mp4", audio: "narration/f_memory.wav", frames: 429, kicker: "EDITORIAL MEMORY", line: "Every decision teaches the desk" },
];

const TOTAL_FRAMES = INTRO_FRAMES + SEGMENTS.reduce((sum, s) => sum + s.frames, 0) + END_FRAMES;

const LowerThird: React.FC<{ kicker: string; line: string }> = ({ kicker, line }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = spring({ frame, fps, config: { damping: 20 } });
  return (
    <div
      style={{
        position: "absolute",
        left: 48,
        bottom: 48,
        opacity: progress,
        transform: `translateX(${interpolate(progress, [0, 1], [-40, 0])}px)`,
        backgroundColor: "rgba(11, 21, 38, 0.85)",
        borderLeft: "6px solid #C22730",
        padding: "18px 26px",
        borderRadius: 10,
        fontFamily: "Segoe UI, Arial, sans-serif",
      }}
    >
      <div style={{ color: "#FF6B74", fontSize: 22, fontWeight: 800, letterSpacing: 3 }}>{kicker}</div>
      <div style={{ color: "#FFFFFF", fontSize: 31, fontWeight: 600, marginTop: 6 }}>{line}</div>
    </div>
  );
};

const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = spring({ frame, fps, config: { damping: 16 } });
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
          opacity: progress,
          transform: `scale(${0.85 + progress * 0.15})`,
          textAlign: "center",
        }}
      >
        <div style={{ color: "#FFFFFF", fontSize: 92, fontWeight: 800 }}>NewsWire</div>
        <div style={{ color: "#FF6B74", fontSize: 36, fontWeight: 700, marginTop: 12 }}>
          Built on Forge for Codegeist 2026
        </div>
        <div style={{ color: "#B9C4DC", fontSize: 26, marginTop: 28 }}>
          Install link and source in the Devpost submission
        </div>
      </div>
    </AbsoluteFill>
  );
};

const SegmentView: React.FC<{ clip: string; audio: string; frames: number; kicker: string; line: string }> = ({
  clip,
  audio,
  frames,
  kicker,
  line,
}) => {
  const frame = useCurrentFrame();
  const fadeIn = interpolate(frame, [0, 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const fadeOut = interpolate(frame, [frames - 12, frames - 1], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fade = Math.min(fadeIn, fadeOut);
  return (
    <AbsoluteFill style={{ backgroundColor: "#14213D" }}>
      <OffthreadVideo
        src={staticFile(clip)}
        style={{ width: "100%", height: "100%", objectFit: "contain" }}
      />
      <Audio src={staticFile(audio)} />
      <LowerThird kicker={kicker} line={line} />
      <AbsoluteFill style={{ backgroundColor: "#000000", opacity: 1 - fade }} />
    </AbsoluteFill>
  );
};

export const FinalVideo: React.FC = () => {
  let cursor = INTRO_FRAMES;
  return (
    <>
      <Sequence from={0} durationInFrames={INTRO_FRAMES}>
        <TitleCard />
      </Sequence>
      {SEGMENTS.map((segment) => {
        const from = cursor;
        cursor += segment.frames;
        return (
          <Sequence key={segment.clip} from={from} durationInFrames={segment.frames}>
            <SegmentView {...segment} />
          </Sequence>
        );
      })}
      <Sequence from={cursor} durationInFrames={END_FRAMES}>
        <EndCard />
      </Sequence>
    </>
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
      <Composition
        id="NewsWireFinal"
        component={FinalVideo}
        durationInFrames={TOTAL_FRAMES}
        fps={30}
        width={1920}
        height={1080}
      />
    </>
  );
};
