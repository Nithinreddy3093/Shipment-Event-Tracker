import { useEffect, useState } from 'react';
import { CatalogueItem } from '../api';
import { Banner, BannerState } from './Banner';

interface CatalogueModalProps {
  catalogue: CatalogueItem[];
  banner: BannerState | null;
  onDismissBanner: () => void;
  onClose: () => void;
  onRename: (code: string, name: string) => Promise<void>;
  onToggleActive: (item: CatalogueItem) => Promise<void>;
}

export function CatalogueModal({
  catalogue,
  banner,
  onDismissBanner,
  onClose,
  onRename,
  onToggleActive,
}: CatalogueModalProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const item of catalogue) {
      next[item.code] = item.name;
    }
    setDrafts(next);
  }, [catalogue]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Event Catalogue (Fixed Order)</h2>
          <button className="banner-close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="modal-body">
          {banner && (
            <Banner banner={banner} onDismiss={onDismissBanner} style={{ marginBottom: 14 }} />
          )}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Code</th>
                  <th>Display Name</th>
                  <th>Rules</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {catalogue.map((item) => (
                  <tr key={item.code}>
                    <td className="mono">{item.order}</td>
                    <td className="mono">{item.code}</td>
                    <td>
                      <input
                        className="input"
                        value={drafts[item.code] ?? item.name}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [item.code]: e.target.value }))
                        }
                      />
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {item.requires_agreement && <div>Needs agreement</div>}
                      {item.required_attribute && (
                        <div className="mono">attr: {item.required_attribute}</div>
                      )}
                      {item.repeatable && <div>Repeatable (occurrence_id)</div>}
                      {!item.requires_agreement &&
                        !item.required_attribute &&
                        !item.repeatable &&
                        '—'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => void onRename(item.code, (drafts[item.code] ?? '').trim())}
                        >
                          Save
                        </button>
                        <button
                          className="btn btn-sm"
                          onClick={() => void onToggleActive(item)}
                        >
                          {item.active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
