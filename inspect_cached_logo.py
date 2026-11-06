from PIL import Image

im = Image.open('public/logo-cached.png')
print('Size:', im.size, 'Mode:', im.mode)
print('Corner pixel (0,0):', im.getpixel((0,0)))
print('Center pixel (192, 46):', im.getpixel((192, 46)))

# Check if there is transparency in the cached image
alphas = [im.getpixel((x, y))[3] for y in range(im.height) for x in range(im.width)]
print('Min alpha:', min(alphas), 'Max alpha:', max(alphas))

# Count pure white vs near white
whites = sum(1 for y in range(im.height) for x in range(im.width) if im.getpixel((x, y))[:3] == (255, 255, 255))
print('Pure white pixels:', whites, 'out of', im.width * im.height)
