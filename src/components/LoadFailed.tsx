import { useT } from '../content/i18n';

/** Says what is missing and offers a reload. `reload={false}` where reloading cannot help. */
export function LoadFailed({ message, reload = true, className = '' }: { message?: string; reload?: boolean; className?: string }) {
  const t = useT();
  return (
    <div role="alert" className={`flex flex-col items-center justify-center gap-3 p-6 text-center ${className}`}>
      <p className="max-w-[36ch] text-ink-2">{message ?? t.errors.part}</p>
      {reload && (
        <button type="button" className="btn-tool" onClick={() => window.location.reload()}>
          {t.errors.reload}
        </button>
      )}
    </div>
  );
}
