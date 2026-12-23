"""Рисует бесшовную фактуру пергамента: site/icons/parchment.jpg. Нужны numpy и Pillow."""
import numpy as np
from PIL import Image
N = 512
rng = np.random.default_rng(7)
fy, fx = np.fft.fftfreq(N)[:, None] * N, np.fft.fftfreq(N)[None, :] * N

def noise(gain):  # фильтр в частотной области — плитка стыкуется сама с собой
    f = np.fft.ifft2(np.fft.fft2(rng.normal(size=(N, N))) * gain).real
    return (f - f.mean()) / f.std()

r = np.hypot(fx, fy)
r[0, 0] = 1
stains = noise(np.where(r < 14, r ** -1.1, 0))
mottle = noise(np.exp(-((r - 30) / 22) ** 2))
pores = noise(np.exp(-((r - 80) / 40) ** 2))
grain = noise(np.exp(-((r - 190) / 60) ** 2))
v = 5.0 * stains + 2.0 * mottle + 1.3 * pores + 1.1 * grain
img = np.array([236, 220, 185])[None, None] + v[..., None] * np.array([1.0, 1.15, 1.5])
Image.fromarray(np.clip(img, 0, 255).astype('uint8')).save('site/icons/parchment.jpg', quality=80, optimize=True)
