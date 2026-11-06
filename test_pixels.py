from PIL import Image

card = Image.open('public/user_logo_card.png')
print('Card size:', card.size)
# Sample corners of the card (are they white or transparent?)
print('Card (5, 5):', card.getpixel((5, 5)))
print('Card (card.width//2, 5):', card.getpixel((card.width//2, 5)))

# Now inspect casagrande_telemetria_header.png
orig = Image.open('public/casagrande_telemetria_header.png')
print('Orig (5, 5):', orig.getpixel((5, 5)))
