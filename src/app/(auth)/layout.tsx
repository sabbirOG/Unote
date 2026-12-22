export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="container-page pt-6"><div className="panel px-4 py-12 sm:py-20"><div className="card rise mx-auto max-w-md p-6 shadow-lg sm:p-8">{children}</div></div></div>;
}
