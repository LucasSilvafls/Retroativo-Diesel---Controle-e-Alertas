from PIL import Image

dark_logo = Image.open('public/logo-casagrande-dark.png')
light_logo = Image.open('public/logo-casagrande-light.png')

# 1. Dark header preview (#0c1017)
dark_bg = Image.new('RGBA', (dark_logo.width + 40, dark_logo.height + 20), (12, 16, 23, 255))
dark_bg.paste(dark_logo, (20, 10), dark_logo)
dark_bg.save('public/preview_dark_header.png')

# 2. Light header preview (#ffffff)
light_bg = Image.new('RGBA', (light_logo.width + 40, light_logo.height + 20), (255, 255, 255, 255))
light_bg.paste(light_logo, (20, 10), light_logo)
light_bg.save('public/preview_light_header.png')

print('Composites saved successfully!')
