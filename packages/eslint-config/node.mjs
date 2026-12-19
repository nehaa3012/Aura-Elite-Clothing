import { baseConfig } from "./base.mjs";

export const nodeConfig = [...baseConfig];

export const domainBoundaryConfig = [
  ...baseConfig,
  {
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "express",
                "express/*",
                "prisma",
                "@prisma/*",
                "ioredis",
                "bullmq",
                "razorpay",
                "@aura/db",
                "@aura/queue",
                "@aura/logger",
              ],
              message: "packages/domain must remain pure with zero framework or vendor imports.",
            },
          ],
        },
      ],
    },
  },
];

export default nodeConfig;
