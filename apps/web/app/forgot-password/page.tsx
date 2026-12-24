import { ForgotPassword } from '@/components/auth/forgot-password';

export default function ForgotPasswordPage() {
  return (
    <ForgotPassword
      endpoint="/api/auth/forgot-password"
      loginHref="/login"
      eyebrow="Secure Access"
      emailLabel="Work Email"
      emailPlaceholder="admin@demo.careloop"
    />
  );
}
