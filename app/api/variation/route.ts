import { reject } from "../../../lib/access";
import { parseFunction } from "../../../lib/expr";
import { mathTool } from "../../../lib/mathtool";

export async function POST(request: Request) {
  const rejected = reject(request);
  if (rejected) return rejected;
  const { f } = (await request.json().catch(() => ({}))) as { f?: unknown };
  try {
    const result = await mathTool<{ error?: string }>({ op: "variation", f: parseFunction(String(f)).python });
    return Response.json(result, { status: result.error ? 422 : 200 });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 422 });
  }
}
