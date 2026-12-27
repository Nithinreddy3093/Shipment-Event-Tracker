export interface BannerState {
  type: 'success' | 'error' | 'info';
  message: string;
}

interface BannerProps {
  banner: BannerState;
  onDismiss: () => void;
  style?: React.CSSProperties;
}

export function Banner({ banner, onDismiss, style }: BannerProps) {
  return (
    <div className={`banner banner-${banner.type}`} role="alert" style={style}>
      <span>{banner.message}</span>
      <button className="banner-close" onClick={onDismiss} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}
