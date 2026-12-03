import { ImageResponse } from "next/og";

export const size = {
  width: 512,
  height: 512,
};
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #064e3b 100%)",
          borderRadius: "112px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "14px",
          }}
        >
          <div
            style={{
              display: "flex",
              gap: "18px",
            }}
          >
            <div
              style={{
                width: "86px",
                height: "86px",
                borderRadius: "24px",
                background: "#6366f1",
              }}
            />
            <div
              style={{
                width: "86px",
                height: "86px",
                borderRadius: "24px",
                background: "#10b981",
              }}
            />
          </div>
          <div
            style={{
              display: "flex",
              gap: "18px",
            }}
          >
            <div
              style={{
                width: "86px",
                height: "86px",
                borderRadius: "24px",
                background: "#f59e0b",
              }}
            />
            <div
              style={{
                width: "86px",
                height: "86px",
                borderRadius: "24px",
                background: "#14b8a6",
              }}
            />
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
