import Image from "next/image";

export default function Logo({ className = "h-11 w-auto" }: { className?: string }) {
  return (
    <>
      <Image
        src="/logo.png"
        alt="RentMind"
        width={467}
        height={482}
        className={`logo-dark ${className}`}
        priority
      />
      <Image
        src="/logo-light.png"
        alt="RentMind"
        width={462}
        height={480}
        className={`logo-light ${className}`}
        priority
      />
    </>
  );
}
