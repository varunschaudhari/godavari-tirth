"use client";

import { useRouter } from "next/navigation";

const NAMES = { mr: "मराठी", hi: "हिंदी", en: "English" } as const;

export function LangSwitch({ current, label }: { current: keyof typeof NAMES; label: string }) {
  const router = useRouter();
  return (
    <select
      aria-label={label}
      className="lang"
      value={current}
      onChange={(e) => {
        document.cookie = `gt_lang=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
        router.refresh();
      }}
    >
      {Object.entries(NAMES).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
}
