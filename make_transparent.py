from PIL import Image

logo = Image.open('public/casagrande-logo-clean-dark.png').convert('RGBA')
bg_color = (12, 16, 23)

# Create a transparent version for dark mode
# We calculate distance from bg_color
out = Image.new('RGBA', logo.size)

for y in range(logo.height):
    for x in range(logo.width):
        r, g, b, a = logo.getpixel((x, y))
        diff = ((r - bg_color[0])**2 + (g - bg_color[1])**2 + (b - bg_color[2])**2) ** 0.5
        if diff < 5:
            # Completely background
            out.putpixel((x, y), (0, 0, 0, 0))
        elif diff < 25:
            # Smooth edge anti-aliasing
            alpha = int((diff - 5) / 20 * 255)
            out.putpixel((x, y), (r, g, b, alpha))
        else:
            out.putpixel((x, y), (r, g, b, 255))

out.save('public/casagrande-logo-dark.png')
print('Saved public/casagrande-logo-dark.png')
