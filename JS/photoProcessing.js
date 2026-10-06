(function (root) {
    'use strict';
    const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
    const MAX_OUTPUT_BYTES = 512 * 1024;
    const MAX_EDGE = 1600;

    function fittedSize(width, height, edge = MAX_EDGE) {
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
            throw new Error('無法讀取照片尺寸。');
        }
        const scale = Math.min(1, edge / Math.max(width, height));
        return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
    }

    function readDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('照片讀取失敗，請重新選擇。'));
            reader.readAsDataURL(blob);
        });
    }

    async function prepare(file) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
            throw new Error('請選擇 JPEG、PNG 或 WebP 照片；HEIC 請先轉成 JPEG。');
        }
        if (!file.size || file.size > MAX_SOURCE_BYTES) throw new Error('原始照片需小於 20 MB。');
        const url = URL.createObjectURL(file);
        const image = new Image();
        try {
            await new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('照片解碼逾時，請換一張照片。')), 15000);
                image.onload = () => { clearTimeout(timer); resolve(); };
                image.onerror = () => { clearTimeout(timer); reject(new Error('照片格式無法讀取。')); };
                image.src = url;
            });
            // HTMLImageElement applies EXIF orientation before drawing to canvas.
            if (image.naturalWidth * image.naturalHeight > 48e6) throw new Error('照片解析度過高，請先縮小照片。');
            let edge = MAX_EDGE;
            let blob;
            let size;
            for (let attempt = 0; attempt < 4; attempt++) {
                size = fittedSize(image.naturalWidth, image.naturalHeight, edge);
                const canvas = document.createElement('canvas');
                canvas.width = size.width;
                canvas.height = size.height;
                const context = canvas.getContext('2d');
                if (!context) throw new Error('瀏覽器無法處理照片。');
                context.fillStyle = '#fff';
                context.fillRect(0, 0, size.width, size.height);
                context.drawImage(image, 0, 0, size.width, size.height);
                blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', attempt ? 0.72 : 0.82));
                canvas.width = canvas.height = 0;
                if (!blob) throw new Error('照片壓縮失敗，請重新選擇。');
                if (blob.size <= MAX_OUTPUT_BYTES) break;
                edge = Math.round(edge * 0.75);
            }
            if (blob.size > MAX_OUTPUT_BYTES) throw new Error('照片仍然過大，請換一張照片。');
            return { blob, dataUrl: await readDataUrl(blob), sourceBytes: file.size, bytes: blob.size, ...size };
        } finally {
            image.onload = image.onerror = null;
            URL.revokeObjectURL(url);
        }
    }
    const api = { prepare, fittedSize, MAX_OUTPUT_BYTES, MAX_EDGE };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.PhotoProcessing = api;
})(typeof window !== 'undefined' ? window : globalThis);
