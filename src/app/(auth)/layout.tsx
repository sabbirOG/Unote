export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="container-page max-w-md py-12"><div className="card rise p-6 sm:p-8">{children}</div></div>;
}
