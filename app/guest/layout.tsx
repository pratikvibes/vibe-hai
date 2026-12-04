import './guest.css';

/* Logged-out view of public playlists and profiles (see middleware.ts). Read-only: playing asks for an account. */
export default function GuestLayout({ children }: { children: React.ReactNode }) { return <>{children}</>; }
