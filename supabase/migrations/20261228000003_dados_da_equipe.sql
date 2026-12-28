-- Dados informados pela equipe em 27/12/2026.
insert into public.configuracao (id) values (1);

insert into public.graduacoes (id, nome, cor, cor2, dan) values
  (1,'Faixa Branca','#f7f5ef',null,null),(2,'Faixa Cinza','#8a8f94',null,null),(3,'Faixa Amarela','#f6cf2f',null,null),
  (4,'Faixa Laranja','#e97a25',null,null),(5,'Faixa Verde','#2e8b45',null,null),(6,'Faixa Azul','#2360b8',null,null),
  (7,'Faixa Marrom','#6e4023',null,null),(8,'Faixa Vermelha','#c8262b',null,null),(9,'Faixa Vermelha e Preta','#c8262b','#111111',null);
insert into public.graduacoes (id, nome, cor, dan) select 9 + d, 'Faixa Preta ' || d || 'º Dan', '#111111', d from generate_series(1,10) d;

-- Telefones ficam fora do código: são cadastrados no painel ou por um arquivo particular.
insert into public.instrutores (nome, telefone) values
  ('Prof. Abraão',null),('Mestre Igor',null),('Prof. Israel',null),('Prof. Sandro',null),
  ('Mestra Grayce',null),('Prof. Gabi',null),('Prof. Robert',null),('Mestre Hernany',null),
  ('Prof. Bruno',null),('Mestre Eduardo',null),('Prof. Erick',null),('Prof. Mireille',null);

insert into public.polos (nome, cidade, mapa_url, ordem) values
  ('CTDT Pinhais','Pinhais','https://maps.app.goo.gl/wiAfiCiwUhaGJwpy6',1),
  ('Academia Movimento do Corpo','Pinhais','https://maps.app.goo.gl/7uJUFmWV5Kksjwx87',2),
  ('CTDT Centro Piraquara','Piraquara','https://maps.app.goo.gl/82LvNNixpoZRSGCD6',3),
  ('Comunidade Cristã Portas Abertas (CCPA)','Piraquara','https://maps.app.goo.gl/UYyJeKBR3Apkptc99',4),
  ('CTDT Guarituba','Piraquara','https://maps.app.goo.gl/CBzHz1hUPDq1f7MYA',5),
  ('Primeira Igreja Batista em Piraquara (PIB)','Piraquara','https://maps.app.goo.gl/aXtWrH9QG9PQAs7dA',6),
  ('1ª Igreja Quadrangular Piraquara (1 IEQ)','Piraquara','https://maps.app.goo.gl/Dnwp4mSWgvhvD4eBA',7),
  ('Igreja Universal do Reino de Deus','Piraquara','https://maps.app.goo.gl/Jp1wb9gBtbGpCKrN7',8),
  ('Arena Paraná Combate (Ginásio Tarumã)','Curitiba','https://maps.app.goo.gl/3vgW5YywkBNJyoi59',9),
  ('Igreja Noah','Curitiba','https://maps.app.goo.gl/GwBKd83B6JyvpZHm9',10);

insert into public.aulas (polo_id, instrutor_id, dias, inicio, fim, turma)
select p.id, i.id, v.dias, v.ini::time, v.fim::time, v.turma from (values
  (1,'Prof. Abraão','{1,3,5}'::int[],'08:30','10:00',null),(1,'Prof. Israel','{1,3,5}','20:00','21:00',null),
  (1,'Mestre Igor','{2,4}','19:30','21:30',null),(1,'Prof. Abraão','{6}','09:30','11:00',null),(1,'Prof. Israel','{6}','16:00','18:00',null),
  (2,'Prof. Sandro','{2,4}','20:00','21:00',null),(2,'Prof. Sandro','{2,4}','21:00','22:00',null),
  (3,'Mestra Grayce','{2,4}','18:30','20:00','Kids'),(3,'Prof. Gabi','{1,3,5}','18:00','19:30',null),(3,'Prof. Gabi','{1,3,5}','19:30','21:00',null),
  (4,'Prof. Robert','{2,4}','19:30','21:00',null),
  (5,'Mestre Hernany','{1,3}','19:30','21:00',null),(5,'Prof. Robert','{2,4}','19:30','21:00',null),(5,'Prof. Robert','{6}','19:30','21:00',null),
  (6,'Prof. Gabi','{2,4}','19:00','20:00',null),(7,'Prof. Bruno','{1,5}','19:30','21:00',null),(8,'Prof. Bruno','{6}','15:00','16:00',null),
  (9,'Mestre Eduardo','{2,4}','19:30','21:00',null),(10,'Prof. Erick','{1,5}','19:00','20:00',null)
) v(ordem, prof, dias, ini, fim, turma)
join public.polos p on p.ordem = v.ordem join public.instrutores i on i.nome = v.prof;
