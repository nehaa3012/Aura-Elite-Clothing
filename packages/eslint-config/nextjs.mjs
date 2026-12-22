import { baseConfig } from "./base.mjs";

export const nextjsConfig = [
  ...baseConfig,
  {
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@aura/db",
                "@aura/db/*",
                "@aura/queue",
                "@aura/queue/*",
                "@aura/storage",
                "@aura/storage/*",
                "@aura/api",
                "@aura/worker",
                "@prisma/*",
                "ioredis",
                "bullmq",
                "express",
              ],
              message:
                "Frontend applications must never import database clients, queues, or backend internals.",
            },
          ],
        },
      ],
    },
  },
];

export default nextjsConfig;
