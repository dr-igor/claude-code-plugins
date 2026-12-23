#include <stdlib.h>

#define STB_IMAGE_IMPLEMENTATION
#define STBI_NO_STDIO
#define STBI_NO_HDR
#define STBI_NO_LINEAR
#define STBI_ONLY_JPEG
#define STBI_ONLY_PNG
#define STBI_ONLY_GIF
#define STBI_ONLY_BMP
#include <stb/stb_image.h>

#define STB_IMAGE_RESIZE_IMPLEMENTATION
#include <stb/stb_image_resize2.h>

#define EXPORT(name) __attribute__((export_name(name)))

static int width;
static int height;

EXPORT("allocate") unsigned char *allocate(int size) { return malloc(size); }

EXPORT("measure") int measure(const unsigned char *file, int size) {
  int channels;
  return stbi_info_from_memory(file, size, &width, &height, &channels);
}

EXPORT("measuredWidth") int measured_width(void) { return width; }

EXPORT("measuredHeight") int measured_height(void) { return height; }

EXPORT("decodeToSize")
unsigned char *decode_to_size(const unsigned char *file, int size, int to_width, int to_height) {
  int channels;
  unsigned char *pixels = stbi_load_from_memory(file, size, &width, &height, &channels, 4);
  if (!pixels || (width == to_width && height == to_height)) return pixels;
  return stbir_resize_uint8_srgb(pixels, width, height, 0, NULL, to_width, to_height, 0, STBIR_RGBA);
}
