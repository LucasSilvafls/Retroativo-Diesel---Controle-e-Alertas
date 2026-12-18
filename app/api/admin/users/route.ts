import { NextRequest, NextResponse } from 'next/server';
import { verifySameOriginMutation } from '@/lib/adminSecurity';
import { escapeHtml, sendEmailViaSmtp } from '@/lib/alertsServer';
import {
  getSupabaseAdminClient,
  recordSecurityAudit,
  requireAuthSession,
} from '@/lib/authServer';
import { normalizeUserRole } from '@/lib/sessionCrypto';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireAuthSession(req, {
    allowedRoles: ['ADMIN'],
    resource: '/api/admin/users',
  });
  if (!auth.ok) return auth.response;

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { success: false, error: 'SUPABASE_SERVICE_ROLE_KEY não configurada no servidor.' },
      { status: 503 }
    );
  }

  const { data, error } = await admin
    .from('perfis_usuario')
    .select('id, nome, email, cargo, perfil, ativo, pode_exportar, ultimo_login_em, criado_em')
    .order('criado_em', { ascending: false });

  if (error) {
    return NextResponse.json(
      { success: false, error: `Falha ao listar usuários: ${error.message}` },
      { status: 500 }
    );
  }

  const users = (data || []).map((row) => {
    const role = normalizeUserRole(row.perfil);
    return {
      id: row.id,
      nome: row.nome,
      email: row.email,
      cargo: row.cargo || '',
      role,
      ativo: row.ativo !== false,
      canExport: role === 'AUDITOR' ? false : Boolean(row.pode_exportar),
      ultimoLoginEm: row.ultimo_login_em || null,
      criadoEm: row.criado_em || null,
    };
  });

  return NextResponse.json(
    { success: true, users },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginMutation(req)) {
    return NextResponse.json(
      { success: false, error: 'Origem da requisição inválida (bloqueio CSRF).' },
      { status: 403 }
    );
  }

  const auth = await requireAuthSession(req, {
    allowedRoles: ['ADMIN'],
    resource: '/api/admin/users',
  });
  if (!auth.ok) return auth.response;

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { success: false, error: 'SUPABASE_SERVICE_ROLE_KEY não configurada no servidor.' },
      { status: 503 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Payload JSON inválido.' }, { status: 400 });
  }

  const nome = String(body.nome || '').trim().slice(0, 120);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
  const cargo = String(body.cargo || '').trim().slice(0, 100) || null;
  const password = String(body.password || '');
  const role = normalizeUserRole(String(body.role || 'AUDITOR'));
  const canExport = role === 'AUDITOR' ? false : body.canExport !== false;
  const sendWelcomeEmail = body.sendWelcomeEmail !== false;

  if (!nome || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { success: false, error: 'Informe nome completo e e-mail corporativo válido.' },
      { status: 400 }
    );
  }
  if (password.length < 8) {
    return NextResponse.json(
      { success: false, error: 'A senha inicial deve possuir ao menos 8 caracteres.' },
      { status: 400 }
    );
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nome },
  });

  if (createError || !created?.user) {
    return NextResponse.json(
      {
        success: false,
        error: createError?.message || 'Não foi possível criar o usuário no Supabase Auth.',
      },
      { status: 400 }
    );
  }

  const { error: profileErr } = await admin.from('perfis_usuario').upsert(
    {
      id: created.user.id,
      nome,
      email,
      cargo,
      perfil: role,
      ativo: true,
      pode_exportar: canExport,
      convidado_por: auth.user.id,
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );

  if (profileErr) {
    return NextResponse.json(
      { success: false, error: `Usuário criado, mas falhou ao gravar perfil: ${profileErr.message}` },
      { status: 500 }
    );
  }

  await recordSecurityAudit({
    userId: auth.user.id,
    email: auth.user.email,
    role: auth.user.role,
    acao: 'ADMIN_USER_CREATE',
    recurso: `/api/admin/users/${created.user.id}`,
    ip: auth.ip,
    userAgent: auth.userAgent,
    detalhes: { targetEmail: email, targetRole: role, canExport },
  });

  let welcomeEmailSent = false;
  if (sendWelcomeEmail) {
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || '').trim() || req.nextUrl.origin;
    const mail = await sendEmailViaSmtp({
      to: [email],
      subject: 'Convite de acesso — Gestão de Diesel & Tarifas',
      text: `Olá ${nome},\n\nSeu acesso ao sistema foi habilitado com perfil ${role}.\nAcesse: ${appUrl}/login\nE-mail: ${email}\n\nNo login, após informar e-mail e senha, o sistema enviará um código numérico de 6 dígitos para este e-mail.`,
      html: `<div style="font-family:sans-serif;padding:24px;color:#0f172a;"><h2>Acesso Habilitado</h2><p>Olá <strong>${escapeHtml(nome)}</strong>,</p><p>Seu acesso ao painel corporativo foi criado com o perfil <strong>${escapeHtml(role)}</strong>.</p><p>Acesse: <a href="${escapeHtml(appUrl)}/login">${escapeHtml(appUrl)}/login</a></p><p>Por segurança, cada login exige e-mail, senha e um código de 6 dígitos enviado para o seu e-mail cadastrado.</p></div>`,
    });
    welcomeEmailSent = mail.sent;
  }

  return NextResponse.json({
    success: true,
    welcomeEmailSent,
    user: {
      id: created.user.id,
      nome,
      email,
      cargo: cargo || '',
      role,
      ativo: true,
      canExport,
    },
  });
}

export async function PATCH(req: NextRequest) {
  if (!verifySameOriginMutation(req)) {
    return NextResponse.json(
      { success: false, error: 'Origem da requisição inválida (bloqueio CSRF).' },
      { status: 403 }
    );
  }

  const auth = await requireAuthSession(req, {
    allowedRoles: ['ADMIN'],
    resource: '/api/admin/users',
  });
  if (!auth.ok) return auth.response;

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { success: false, error: 'SUPABASE_SERVICE_ROLE_KEY não configurada no servidor.' },
      { status: 503 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Payload JSON inválido.' }, { status: 400 });
  }

  const targetId = String(body.id || '').trim();
  if (!targetId) {
    return NextResponse.json({ success: false, error: 'ID do usuário obrigatório.' }, { status: 400 });
  }

  const patch: Record<string, unknown> = {
    atualizado_em: new Date().toISOString(),
  };

  if (typeof body.nome === 'string' && body.nome.trim()) {
    patch.nome = body.nome.trim().slice(0, 120);
  }
  if (typeof body.cargo === 'string') {
    patch.cargo = body.cargo.trim().slice(0, 100) || null;
  }

  let nextRole: ReturnType<typeof normalizeUserRole> | undefined;
  if (typeof body.role === 'string') {
    nextRole = normalizeUserRole(body.role);
    if (targetId === auth.user.id && nextRole !== 'ADMIN') {
      return NextResponse.json(
        { success: false, error: 'Você não pode remover o próprio perfil de Administrador.' },
        { status: 400 }
      );
    }
    patch.perfil = nextRole;
    if (nextRole === 'AUDITOR') {
      patch.pode_exportar = false;
    }
  }

  if (typeof body.ativo === 'boolean') {
    if (targetId === auth.user.id && !body.ativo) {
      return NextResponse.json(
        { success: false, error: 'Você não pode desativar a própria conta.' },
        { status: 400 }
      );
    }
    patch.ativo = body.ativo;
  }

  if (typeof body.canExport === 'boolean') {
    patch.pode_exportar = nextRole === 'AUDITOR' ? false : body.canExport;
  }

  if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
    if (body.newPassword.length < 8) {
      return NextResponse.json(
        { success: false, error: 'A nova senha deve possuir ao menos 8 caracteres.' },
        { status: 400 }
      );
    }
    const { error: pwErr } = await admin.auth.admin.updateUserById(targetId, {
      password: body.newPassword,
    });
    if (pwErr) {
      return NextResponse.json(
        { success: false, error: `Falha ao redefinir senha: ${pwErr.message}` },
        { status: 400 }
      );
    }
  }

  const { data: updated, error: updateErr } = await admin
    .from('perfis_usuario')
    .update(patch)
    .eq('id', targetId)
    .select('id, nome, email, cargo, perfil, ativo, pode_exportar, ultimo_login_em')
    .single();

  if (updateErr || !updated) {
    return NextResponse.json(
      { success: false, error: updateErr?.message || 'Falha ao atualizar usuário.' },
      { status: 500 }
    );
  }

  await recordSecurityAudit({
    userId: auth.user.id,
    email: auth.user.email,
    role: auth.user.role,
    acao: 'ADMIN_USER_UPDATE',
    recurso: `/api/admin/users/${targetId}`,
    ip: auth.ip,
    userAgent: auth.userAgent,
    detalhes: {
      targetEmail: updated.email,
      perfil: updated.perfil,
      ativo: updated.ativo,
      pode_exportar: updated.pode_exportar,
      passwordReset: Boolean(body.newPassword),
    },
  });

  const normalizedRole = normalizeUserRole(updated.perfil);
  return NextResponse.json({
    success: true,
    user: {
      id: updated.id,
      nome: updated.nome,
      email: updated.email,
      cargo: updated.cargo || '',
      role: normalizedRole,
      ativo: updated.ativo !== false,
      canExport: normalizedRole === 'AUDITOR' ? false : Boolean(updated.pode_exportar),
      ultimoLoginEm: updated.ultimo_login_em || null,
    },
  });
}
