// غيّر القيم دي من Supabase → Project Settings → API
window.APP_CONFIG = {
  SUPABASE_URL: 'https://dttszrtrqakuyzsmcfsi.supabase.co/rest/v1/',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR0dHN6cnRycWFrdXl6c21jZnNpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwMzYwMjIsImV4cCI6MjExMTYxMjAyMn0.yFCMk6P9nS3LZwutVclnaCQxcgumdhc4a6udlT1U_tk',
  // الدومين الداخلي للإيميلات الوهمية (لازم يكون نفس EMAIL_DOMAIN في الـ Edge Function)
  EMAIL_DOMAIN: 'cable.local',
};
