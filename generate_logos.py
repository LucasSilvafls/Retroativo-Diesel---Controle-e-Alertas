from PIL import Image

im = Image.open('public/logo-cached.png')
print('Input size:', im.size)

# Create dark mode version
dark_im = Image.new('RGBA', im.size)
light_im = Image.new('RGBA', im.size)

for y in range(im.height):
    for x in range(im.width):
        r, g, b, a = im.getpixel((x, y))
        if a == 0:
            dark_im.putpixel((x, y), (0, 0, 0, 0))
            light_im.putpixel((x, y), (0, 0, 0, 0))
            continue
            
        light_im.putpixel((x, y), (r, g, b, a))
        
        # Check if it's green ribbon
        # Green pixels: G > R + 20 and G > B + 20
        is_green = (g > r + 15) and (g > b + 15)
        
        # Check if it's yellow road dash
        # Yellow pixels: R > 130 and G > 130 and B < 100
        is_yellow = (r > 120) and (g > 120) and (b < 100)
        
        # Check if it's dark text / road border
        # In the original, the text is dark charcoal/black (r < 80, g < 80, b < 80)
        # or reflection (a gradient of the black text fading down)
        if is_green or is_yellow:
            # Keep brand green and road yellow as-is!
            dark_im.putpixel((x, y), (r, g, b, a))
        else:
            # It is the text or dark graphic elements!
            # In dark mode, invert luminance so black becomes white/silver
            # For a pixel with darkness d = 255 - max(r, g, b):
            # The darker it was in the original, the whiter it should be in dark mode!
            luminance = (r * 0.299 + g * 0.587 + b * 0.114)
            # If luminance is low (dark letter), make it bright white (245..255)
            # If luminance is high (white highlight), invert accordingly
            new_val = int(255 - luminance * 0.85)
            # Clip between 200 and 255 for solid letters
            if luminance < 60:
                new_r = new_g = new_b = 255
            else:
                new_r = new_g = new_b = min(255, max(180, new_val))
                
            dark_im.putpixel((x, y), (new_r, new_g, new_b, a))

dark_im.save('public/logo-casagrande-dark.png')
light_im.save('public/logo-casagrande-light.png')
print('Saved public/logo-casagrande-dark.png and public/logo-casagrande-light.png successfully!')
