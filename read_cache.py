from PIL import Image

cache_path = r'.next\cache\images\Sx3e_7mAE_pqLhFGjyzzry6VM01q7BQqupkqiVHYQ3o\86400.1794010959638.4O8g4aKgO56Im4osxWGxFhXeh0rMdcyiUn-tidQ2KF8.InYwIg.webp'
im = Image.open(cache_path)
print('Cached image format:', im.format, 'size:', im.size, 'mode:', im.mode)
im.save('public/logo-cached.png')
print('Saved to public/logo-cached.png!')
