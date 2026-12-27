import { Download, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        onClick={handleClick}
        className={`flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 font-medium text-slate-100 transition-colors hover:border-blue-500 hover:bg-slate-800 whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2 text-sm'
        }`}
      >
        {isInstallable ? <Download className="h-3.5 w-3.5 text-emerald-400" /> : <Smartphone className="h-3.5 w-3.5 text-blue-400" />}
        <span>{isInstallable ? 'Cài app Android' : 'Mở như app Android'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-2xl font-bold text-white">Cài lên điện thoại Android</h3>
              <button
                onClick={() => setShowGuide(false)}
                aria-label="Đóng hướng dẫn"
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-300">
              {isIOS ? (
                <p>
                  Trên iPhone/iPad: bấm nút <strong className="text-white">Chia sẻ</strong> trên Safari rồi chọn{' '}
                  <strong className="text-white">Thêm vào màn hình chính</strong>.
                </p>
              ) : isAndroid ? (
                <ol className="list-decimal space-y-2 pl-5">
                  <li>
                    Mở link game bằng trình duyệt <strong className="text-white">Google Chrome</strong> trên Android.
                  </li>
                  <li>
                    Bấm biểu tượng <strong className="text-white">⋮</strong> ở góc trên bên phải.
                  </li>
                  <li>
                    Chọn <strong className="text-white">Cài đặt ứng dụng</strong> (hoặc <strong className="text-white">Thêm vào màn hình chính</strong>).
                  </li>
                </ol>
              ) : (
                <ol className="list-decimal space-y-2 pl-5">
                  <li>
                    Mở link chia sẻ này trên <strong className="text-white">Chrome Android</strong>.
                  </li>
                  <li>
                    Bấm menu <strong className="text-white">⋮</strong> → <strong className="text-white">Cài đặt ứng dụng</strong> để có biểu tượng ngoài màn hình chính, chạy toàn màn hình không thanh địa chỉ.
                  </li>
                  <li>
                    Muốn xuất file <strong className="text-white">.apk</strong> riêng: có thể bọc trực tiếp bản web này bằng <strong className="text-white">Capacitor</strong> hoặc <strong className="text-white">PWABuilder</strong>.
                  </li>
                </ol>
              )}
            </div>

            <button
              onClick={() => setShowGuide(false)}
              className="mt-6 min-h-[44px] w-full rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-500"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  );
}
