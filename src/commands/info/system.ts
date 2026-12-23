import { defineCommand } from "../../core/commands";

function toMb(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(2);
}
export default defineCommand({
  name: "system",
  description: "Show memory, CPU and version info",
  async handler({ sock, m, user }) {
    const { heapUsed, heapTotal, rss } = process.memoryUsage();
    const cpuUsage = process.cpuUsage();
    const cpuPercent = ((cpuUsage.user + cpuUsage.system) / 1000000).toFixed(2);
    const waVersion = await sock.config.version.join(", ");
    const pawVersion = "0.0.5";
    await sock.sendTextWithLang(m.chat, {
      language: user.language!,
      key: "SYSTEM",
      args: {
        heap: toMb(heapUsed),
        heapTotal: toMb(heapTotal),
        rss: toMb(rss),
        cpu: cpuPercent,
        WAversion: waVersion,
        pawVersion: pawVersion,
      },
      opts: {
        quoted: m,
      },
    });
  },
});
