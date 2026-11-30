/** Call screens: no site navigation, to prevent accidental taps during a paid call. */
export default function FocusLayout({ children }: { children: React.ReactNode }) {
  return <main id="main">{children}</main>;
}
