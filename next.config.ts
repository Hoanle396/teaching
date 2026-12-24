import type { NextConfig } from "next";

const voice = process.env.VOICE_ORIGIN;

export default {
  devIndicators: false,
  output: "standalone",
  poweredByHeader: false,
  // Chuyển cả WebSocket, nên bên ngoài chỉ cần thấy một cổng. voice-server tự hỏi lại trang web xem ai được vào.
  rewrites: async () => (voice ? [{ source: "/voice", destination: `${voice}/voice` }] : []),
} satisfies NextConfig;
