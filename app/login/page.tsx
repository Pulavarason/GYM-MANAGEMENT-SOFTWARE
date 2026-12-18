import Link from 'next/link';
import LoginForm from './login-form';
export default function LoginPage(){return <main className="auth-page"><section className="auth-card"><div className="brand-mark">🏋</div><div className="eyebrow">GYMOS BUSINESS OS</div><h1>Welcome back</h1><p>Sign in to your GymOS workspace.</p><LoginForm/><div className="auth-links"><Link href="/forgot-password">Forgot password?</Link><Link href="/apply">Register a gym</Link></div></section><div className="auth-foot">Secure access for gym teams and members</div></main>}
