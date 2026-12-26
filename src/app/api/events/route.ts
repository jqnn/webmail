import { getSession } from "~/server/auth/session";
import { listen, type MailEvent } from "~/server/mail/events";
import { watchInbox } from "~/server/mail/watch";

export const dynamic = "force-dynamic";

/** Reports to an open tab, for as long as it is open, what has changed. */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });
  const text = new TextEncoder();
  let end = () => undefined as void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (line: string) => {
        try {
          controller.enqueue(text.encode(line));
        } catch {
          end();
        }
      };
      const stopListening = listen(session.email, (event: MailEvent) =>
        write(`data: ${JSON.stringify(event)}\n\n`),
      );
      const stopWatching = watchInbox(session);
      // Proxies end connections on which nothing happens for a minute.
      const pulse = setInterval(() => write(": \n\n"), 25_000);
      let ended = false;
      end = () => {
        if (ended) return;
        ended = true;
        clearInterval(pulse);
        stopListening();
        stopWatching();
        try {
          controller.close();
        } catch {
          // The browser was faster.
        }
      };
      request.signal.addEventListener("abort", end);
      write("retry: 3000\n\n");
    },
    cancel: () => end(),
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      // nginx would otherwise collect the messages.
      "X-Accel-Buffering": "no",
    },
  });
}
