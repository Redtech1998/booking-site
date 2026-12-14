import { ImageResponse } from "next/og";

export const alt = "RSE Post Production House — Book Your Wedding Editing Slot";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          backgroundColor: "#0f0f10",
          backgroundImage:
            "radial-gradient(circle at 82% 20%, rgba(107, 46, 76, 0.55) 0%, rgba(15, 15, 16, 0) 60%)",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "10px 20px",
              borderRadius: "999px",
              backgroundColor: "rgba(107, 46, 76, 0.35)",
              border: "1px solid rgba(245, 230, 204, 0.35)",
              color: "#f5e6cc",
              fontSize: "20px",
              fontWeight: 700,
              letterSpacing: "1.5px",
              textTransform: "uppercase",
            }}
          >
            RSE | Post Production House
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              fontSize: "20px",
              color: "#34d399",
              fontWeight: 700,
            }}
          >
            <span
              style={{
                width: "10px",
                height: "10px",
                borderRadius: "999px",
                backgroundColor: "#34d399",
              }}
            />
            <span>3 Dedicated Edit Suites</span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "960px" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "16px",
              fontSize: "66px",
              fontWeight: 800,
              lineHeight: 1.1,
              letterSpacing: "-1.5px",
              color: "#ffffff",
            }}
          >
            <span>Book Your Wedding</span>
            <span style={{ color: "#f5e6cc" }}>Editing Slot</span>
          </div>
          <div
            style={{
              fontSize: "28px",
              lineHeight: 1.4,
              color: "#d4d4d8",
            }}
          >
            Wedding Highlights, Teasers, Multicam Films &amp; 4K Color Grading for Studios Worldwide.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255, 255, 255, 0.14)",
            paddingTop: "28px",
            fontSize: "22px",
            color: "#f5e6cc",
            fontWeight: 600,
          }}
        >
          <span>100% NDA Protected | Guaranteed Delivery Timeline</span>
          <span style={{ color: "#a1a1aa" }}>book.rsegnr.in</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
