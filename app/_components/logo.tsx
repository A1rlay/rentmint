import Image from "next/image";

/**
 * One mark. The app committed to a single light palette, so the previous
 * light/dark pair (two <Image> tags with CSS deciding which was visible)
 * shipped an extra request and a flash for no benefit.
 */
export default function Logo({ className = "h-11 w-auto" }: { className?: string }) {
  return (
    <Image
      src="/logo-light.png"
      alt="RentMind"
      width={462}
      height={480}
      className={className}
      priority
    />
  );
}
