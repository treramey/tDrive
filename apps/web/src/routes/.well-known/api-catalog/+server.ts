import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) =>
  Response.json(
    {
      linkset: [
        {
          anchor: `${url.origin}/api/capabilities`,
          "service-desc": [
            {
              href: `${url.origin}/openapi.json`,
              type: "application/openapi+json",
            },
          ],
          "service-doc": [
            { href: `${url.origin}/llms.txt`, type: "text/markdown" },
          ],
        },
      ],
    },
    {
      headers: {
        "Cache-Control": "public, max-age=60",
        "Content-Type": "application/linkset+json",
      },
    }
  );
