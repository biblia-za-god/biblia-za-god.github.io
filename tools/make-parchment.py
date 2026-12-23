"""Рисует бесшовную фактуру пергамента: site/icons/parchment.jpg. Нужны numpy и Pillow."""
import numpy as np
from PIL import Image
N = 1024
rng = np.random.default_rng(7)
fy, fx = np.fft.fftfreq(N)[:, None] * N, np.fft.fftfreq(N)[None, :] * N

def noise(gain):  # фильтр в частотной области — плитка стыкуется сама с собой
    f = np.fft.ifft2(np.fft.fft2(rng.normal(size=(N, N))) * gain).real
    return (f - f.mean()) / f.std()

r = np.hypot(fx, fy)
r[0, 0] = 1
k = N / 512  # узор того же масштаба, но плитка вдвое больше — повтор незаметен
stains = noise(np.where(r < 20, r ** -1.1, 0))
mottle = noise(np.exp(-((r - 30 * k) / (22 * k)) ** 2))
pores = noise(np.exp(-((r - 80 * k) / (40 * k)) ** 2))
grain = noise(np.exp(-((r - 190 * k) / (60 * k)) ** 2))
v = 5.0 * stains + 2.0 * mottle + 1.3 * pores + 1.1 * grain
img = np.array([241, 217, 168])[None, None] + v[..., None] * np.array([0.8, 1.35, 2.2])
Image.fromarray(np.clip(img, 0, 255).astype('uint8')).save('site/icons/parchment.jpg', quality=72, optimize=True)
