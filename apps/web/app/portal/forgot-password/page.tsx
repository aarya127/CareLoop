import { ForgotPassword } from '@/components/auth/forgot-password';

export default function PatientPortalForgotPasswordPage() {
  return (
    <ForgotPassword
      endpoint="/api/patient-portal/forgot-password"
      loginHref="/portal/login"
      eyebrow="Patient Portal"
      emailLabel="Email"
      emailPlaceholder="you@example.com"
    />
  );
}
