import type { ReactNode } from "react";

/** A template is recreated on every navigation, so the form fades in each time login and sign-up swap. */
export default function AuthTemplate({ children }: { children: ReactNode }) {
  return <div className="fade mx-auto my-auto w-full max-w-md has-[.auth-wide]:max-w-2xl">{children}</div>;
}
