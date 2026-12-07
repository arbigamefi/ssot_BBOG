"use client";

import dynamic from "next/dynamic";

/** Only an invited visitor sees it, and who invited them is in the browser, so it loads after the page. */
export const InviteStrip = dynamic(() => import("./invite-note").then((mod) => mod.InviteNote), {
  ssr: false
});
