#pragma once

#ifdef __cplusplus
extern "C" {
#endif

const char *studio_engine_version(void);
char *studio_engine_last_error(void);
void studio_engine_string_free(char *p);
int studio_engine_init(void);
char *studio_engine_hw_encoder(void);
char *studio_engine_data_root(void);
char *studio_engine_create_project(const char *name);

#ifdef __cplusplus
}
#endif
