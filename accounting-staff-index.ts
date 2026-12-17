import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import { execute, project, validatePermissions, SUPPORTED_MODULES } from './domain.mjs';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body, status = 200)=>new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    }
  });
const db = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: {
    persistSession: false,
    autoRefreshToken: false
  }
});
const uuid = (value)=>typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const checked = (result)=>{
  if (result.error) throw result.error;
  return result.data;
};
async function context(userId) {
  const member = checked(await db.from('accounting_staff').select('*').eq('user_id', userId).maybeSingle());
  if (member && !member.active) {
    throw Error('staff_access_denied');
  }
  const ownerId = member?.owner_id || userId;
  const sub = checked(await db.from('subscriptions').select('user_id,active,expires_at,module_type,staff_limit').eq('user_id', ownerId).maybeSingle());
  if (!sub || !sub.active || sub.expires_at && Date.parse(sub.expires_at) < Date.now()) {
    throw Error('subscription_inactive');
  }
  if (!SUPPORTED_MODULES.includes(sub.module_type)) {
    throw Error('unsupported_module');
  }
  return {
    role: member ? 'staff' : 'owner',
    member,
    sub,
    ownerId
  };
}
Deno.serve(async (req)=>{
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: cors
    });
  }
  if (req.method !== 'POST') {
    return json({
      error: 'method_not_allowed'
    }, 405);
  }
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) {
      return json({
        error: 'unauthorized'
      }, 401);
    }
    const { data: { user }, error } = await db.auth.getUser(token);
    if (error || !user) {
      return json({
        error: 'unauthorized'
      }, 401);
    }
    const text = await req.text();
    if (text.length > 256000) {
      return json({
        error: 'request_too_large'
      }, 413);
    }
    const body = JSON.parse(text);
    const ctx = await context(user.id);
    const { role, member, sub, ownerId } = ctx;
    if (body.action === 'context') {
      return json({
        role,
        ownerId,
        moduleType: sub.module_type,
        staffLimit: sub.staff_limit,
        member: member ? {
          user_id: member.user_id,
          login_id: member.login_id,
          display_name: member.display_name,
          permissions: member.permissions,
          updated_at: member.updated_at
        } : null
      });
    }
    if (role === 'owner') {
      if (body.action === 'list') {
        const staff = checked(await db.from('accounting_staff').select('user_id,login_id,display_name,active,permissions,updated_at,created_at').eq('owner_id', ownerId).order('created_at'));
        const log = checked(await db.from('accounting_staff_audit').select('id,actor_name,action,result,created_at').eq('owner_id', ownerId).order('created_at', {
          ascending: false
        }).limit(100));
        return json({
          staff,
          log,
          staffLimit: sub.staff_limit
        });
      }
      if (body.action === 'create') {
        const login = String(body.loginId || '').trim().toLowerCase();
        const password = String(body.password || '');
        const name = String(body.displayName || '').trim().slice(0, 100);
        const permissions = validatePermissions(body.permissions);
        if (!/^[a-z0-9_-]{4,32}$/.test(login) || password.length < 10 || password.length > 128 || !name) {
          return json({
            error: 'اكتب اسماً ومعرّفاً من 4 إلى 32 حرفاً إنكليزياً، وكلمة مرور من 10 أحرف على الأقل.'
          }, 400);
        }
        const count = await db.from('accounting_staff').select('user_id', {
          count: 'exact',
          head: true
        }).eq('owner_id', ownerId);
        if (count.error) throw count.error;
        if ((count.count || 0) >= sub.staff_limit) {
          throw Error('staff_limit_reached');
        }
        const created = checked(await db.auth.admin.createUser({
          email: login + '@ha-accounting.invalid',
          password,
          email_confirm: true,
          user_metadata: {
            login_id: login
          }
        }));
        try {
          checked(await db.rpc('ha_register_staff', {
            p_owner: ownerId,
            p_user: created.user.id,
            p_login: login,
            p_name: name,
            p_permissions: permissions
          }));
        } catch (error) {
          const cleanup = await db.auth.admin.deleteUser(created.user.id);
          if (cleanup.error) {
            console.error('orphan staff Auth cleanup failed', created.user.id);
          }
          throw error;
        }
        return json({
          ok: true,
          loginId: login
        }, 201);
      }
      if ([
        'update',
        'delete',
        'reset-password'
      ].includes(body.action)) {
        if (!uuid(body.userId)) {
          return json({
            error: 'invalid_user'
          }, 400);
        }
        const target = checked(await db.from('accounting_staff').select('user_id').eq('owner_id', ownerId).eq('user_id', body.userId).maybeSingle());
        if (!target) {
          return json({
            error: 'forbidden'
          }, 403);
        }
        if (body.action === 'delete') {
          checked(await db.from('accounting_staff').update({
            active: false,
            updated_at: new Date().toISOString()
          }).eq('owner_id', ownerId).eq('user_id', body.userId));
          checked(await db.auth.admin.deleteUser(body.userId));
          return json({
            ok: true
          });
        }
        if (body.action === 'reset-password') {
          const password = String(body.password || '');
          if (password.length < 10 || password.length > 128) {
            return json({
              error: 'كلمة المرور من 10 إلى 128 حرفاً.'
            }, 400);
          }
          checked(await db.auth.admin.updateUserById(body.userId, {
            password
          }));
          return json({
            ok: true
          });
        }
        const patch = {
          updated_at: new Date().toISOString()
        };
        if (body.permissions !== undefined) {
          patch.permissions = validatePermissions(body.permissions);
        }
        if (typeof body.active === 'boolean') {
          patch.active = body.active;
        }
        if (body.displayName !== undefined) {
          patch.display_name = String(body.displayName || '').trim().slice(0, 100);
          if (!patch.display_name) {
            throw Error('الاسم مطلوب.');
          }
        }
        checked(await db.from('accounting_staff').update(patch).eq('owner_id', ownerId).eq('user_id', body.userId));
        return json({
          ok: true
        });
      }
      return json({
        error: 'unknown_action'
      }, 400);
    }
    if (![
      'read',
      'command'
    ].includes(body.action)) {
      return json({
        error: 'forbidden'
      }, 403);
    }
    const row = checked(await db.from('accounting_workspaces').select('data,updated_at').eq('user_id', ownerId).maybeSingle());
    if (!row?.data) {
      return json({
        error: 'صاحب المتجر يفتح حسابه ويحدث البيانات أولاً.'
      }, 409);
    }
    if (body.action === 'read') {
      return json({
        snapshot: project(row.data, sub.module_type, member),
        revision: row.updated_at,
        member: {
          ...member,
          owner_id: undefined
        },
        moduleType: sub.module_type
      });
    }
    if (!uuid(body.operationId)) {
      return json({
        error: 'invalid_operation_id'
      }, 400);
    }
    const prior = checked(await db.from('accounting_staff_audit').select('result').eq('id', body.operationId).eq('actor_id', user.id).eq('owner_id', ownerId).maybeSingle());
    if (prior) {
      return json({
        duplicate: true,
        result: prior.result
      });
    }
    if (body.revision !== row.updated_at) {
      return json({
        error: 'workspace_conflict'
      }, 409);
    }
    const command = body.command;
    if (!command || typeof command.action !== 'string') {
      return json({
        error: 'invalid_command'
      }, 400);
    }
    const next = execute(row.data, sub.module_type, member, command);
    const committed = checked(await db.rpc('ha_staff_commit', {
      p_owner: ownerId,
      p_actor: user.id,
      p_member_revision: member.updated_at,
      p_revision: row.updated_at,
      p_data: next.data,
      p_operation: body.operationId,
      p_action: command.action,
      p_result: next.result
    }));
    return json(committed);
  } catch (error) {
    const message = String(error?.message || error);
    if (/staff_limit_reached/.test(message)) {
      return json({
        error: 'وصلت للعدد المسموح من الموظفين. راجع الأدمن الرئيسي لزيادته.'
      }, 409);
    }
    if (/staff_access_changed|staff_access_denied|subscription_inactive/.test(message)) {
      return json({
        error: 'staff_access_denied'
      }, 403);
    }
    if (/workspace_conflict|duplicate key/.test(message)) {
      return json({
        error: 'workspace_conflict'
      }, 409);
    }
    if (/unsupported_module/.test(message)) {
      return json({
        error: 'إدارة الموظفين متاحة للأسواق والمعالجات والنشاط الكامل.'
      }, 400);
    }
    console.error('accounting-staff request rejected', message);
    return json({
      error: /relation .* does not exist|column .* does not exist|schema cache/i.test(message) ? 'ثبّت ملف SQL وتحديث الدوال أولاً.' : message.includes('not allowed') ? 'عملية غير مسموحة.' : message
    }, 400);
  }
});
