import { type ComponentProps, createContext, useContext } from 'react';
import { LedText } from '@/components/lights/LedText';
import { Button } from '@/components/ui/button';
import { Field, type FieldProps } from '@/components/ui/field';
import { Spinner } from '@/components/ui/misc';
import { cn } from '@/lib/utils';

/**
 * 灯りの扉の中か。中なら、入力欄の見出しと主なボタンの文字も、灯りの粒で描く。
 * 「明るい」テーマや、灯りを描けない端末では null で、ふつうの文字になる。
 */
export const AuthLights = createContext<{ open: boolean } | null>(null);

/** 粒の文字。本物の文字も残るので、名前・読み上げ・見出しと欄の結び付きは変わらない。 */
export function AuthLed({ children }: { children: string }) {
  const lights = useContext(AuthLights);
  if (!lights) return children;
  return (
    <LedText delay={lights.open ? 0.3 : null} className="auth-led">
      {children}
    </LedText>
  );
}

export function AuthField({ label, ...props }: FieldProps & { label: string }) {
  return <Field {...props} label={<AuthLed>{label}</AuthLed>} />;
}

/** 主なボタン。灯りの扉では、粒の文字が映えるよう、暗い面をあたたかい光で縁取る。 */
export function AuthButton({
  busy,
  children,
  variant = 'primary',
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, 'children' | 'asChild'> & {
  busy?: boolean;
  children: string;
}) {
  const lights = useContext(AuthLights);
  return (
    <Button
      type="submit"
      variant={variant}
      size="lg"
      block
      className={cn(lights && variant === 'primary' && 'auth-glow', className)}
      {...props}
    >
      {busy ? <Spinner className="size-5" /> : <AuthLed>{children}</AuthLed>}
    </Button>
  );
}

/** 主なボタンと同じ見た目のリンク。 */
export function AuthLink({ href, children }: { href: string; children: string }) {
  const lights = useContext(AuthLights);
  return (
    <Button variant="primary" size="lg" block asChild className={cn(lights && 'auth-glow')}>
      <a href={href}>
        <AuthLed>{children}</AuthLed>
      </a>
    </Button>
  );
}
