from PIL import Image

im = Image.open('public/assets/aistudio/image_84ffe386.png')
# Let's crop x=0 to 320, y=0 to 71
brand_crop = im.crop((0, 0, 320, 71))
brand_crop.save('public/casagrande_telemetria_header.png')
print('Saved public/casagrande_telemetria_header.png, size:', brand_crop.size)
